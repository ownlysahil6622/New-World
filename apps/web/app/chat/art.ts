// Which drawing a dish gets (pure, no React, so it can be tested over the whole menu).
// tiles.tsx turns an ArtChoice into SVG. The trust rule lives here, in one place:
//   - a veg dish never shows egg, meat or fish, whatever its name;
//   - an egg dish may show egg, never meat or fish;
//   - meat is drawn only for a non-veg dish, or (diet unknown) when the name plainly says so.

export type Family =
  | "biryani"
  | "south"
  | "tandoor"
  | "wok"
  | "italian"
  | "healthy"
  | "thali"
  | "chaat"
  | "cafe"
  | "sweet"
  | "neutral";

export type Diet = "veg" | "egg" | "non_veg";

// First match wins. Dish words come before restaurant cuisines.
const WORDS: Array<[Family, RegExp]> = [
  ["biryani", /biryani|pulao|mughlai|haleem|handi|korma|phirni/],
  ["chaat", /chaat|pani ?puri|golgappa|bhel|sev puri|vada pav|pav bhaji|street food|kachori|samosa/],
  ["sweet", /dessert|sweet|rasmalai|gulab|jamun|kheer|halwa|payasam|jalebi|rasgulla|barfi|ladoo|kulfi|brownie|cake/],
  ["cafe", /coffee|chai|\btea\b|cafe|breakfast|continental|sandwich|toast|pancake|omelette|egg bhurji|croissant/],
  ["south", /dosa|idli|vada|uttapam|appam|sambar|rasam|pongal|bath|kerala|andhra|gongura|chettinad|coastal|mangalorean|seafood|fish|prawn|ghee roast|parotta|neer|south indian|meals/],
  ["wok", /noodle|hakka|manchurian|fried rice|chilli|schezwan|momo|thai|curry bowl|\bpad |pan-asian|chinese|indo-chinese|wok|dim sum|ramen/],
  ["italian", /pizza|pasta|garlic bread|italian|lasagne|risotto|margherita/],
  ["healthy", /salad|bowl|healthy|quinoa|smoothie|millet|sprout|\blight\b/],
  ["thali", /thali|gujarati|rajasthani|dal baati|dhokla|khichdi|undhiyu/],
  ["tandoor", /tikka|kebab|kabab|tandoor|naan|kulcha|roti|dal makhani|butter|paneer|punjabi|north indian|seekh|chole|rajma|sigri/],
];

export function familyFor(...texts: Array<string | string[] | undefined>): Family {
  const hay = texts.flat().filter(Boolean).join(" ").toLowerCase();
  for (const [f, re] of WORDS) if (re.test(hay)) return f;
  return "neutral";
}

/** Callers pass `diet` when they have it; the older boolean `veg` still means "veg". */
export function dietOf(veg?: boolean, diet?: Diet): Diet | undefined {
  return diet ?? (veg ? "veg" : undefined);
}

/** Pieces in a curry: light (paneer), meat, dark meat, egg halves, or vegetables. */
export type Chunk = "paneer" | "meat" | "darkMeat" | "egg" | "veg";

export type ArtChoice =
  | { k: "pancakes" }
  | { k: "breakfast"; egg: boolean }
  | { k: "drink"; liquid: string; ice?: boolean; mint?: boolean; lime?: boolean; fizz?: boolean }
  | { k: "cup"; surface?: string; crema?: string }
  | { k: "cake"; top: string; front: string; side: string; layer?: string }
  | { k: "sweetBowl"; gravy: string }
  | { k: "soup"; gravy: string }
  | { k: "curry"; gravy: string; chunk?: Chunk }
  | { k: "rasmalai" }
  | { k: "sweet"; ball?: string; hi?: string; syrup?: string }
  | { k: "bread" }
  | { k: "fruit" }
  | { k: "salad" }
  | { k: "biryani"; top: "leg" | "egg" | "veg" }
  | { k: "pizza"; meat: boolean }
  | { k: "noodles"; strand?: string; sauce?: string }
  | { k: "rice"; style: "fried" | "plain" | "yellow" | "red" }
  | { k: "kebab"; meat: boolean; skewers: boolean }
  | { k: "fish" }
  | { k: "chaat" }
  | { k: "idli" }
  | { k: "dosa" }
  | { k: "thali" }
  | { k: "spread" }
  | { k: "burger" }
  | { k: "fries"; dip?: string }
  | { k: "dumplings"; fried?: boolean }
  | { k: "wrap" }
  | { k: "sushi"; fish: boolean }
  | { k: "dip"; food: string };

/** What animal protein a drawing shows. The test holds every veg and egg dish to this. */
export function proteinsOf(c: ArtChoice): Array<"meat" | "fish" | "egg"> {
  switch (c.k) {
    case "breakfast":
      return c.egg ? ["egg"] : [];
    case "biryani":
      return c.top === "leg" ? ["meat"] : c.top === "egg" ? ["egg"] : [];
    case "curry":
      return c.chunk === "meat" || c.chunk === "darkMeat" ? ["meat"] : c.chunk === "egg" ? ["egg"] : [];
    case "kebab":
    case "pizza":
      return c.meat ? ["meat"] : [];
    case "fish":
      return ["fish"];
    case "sushi":
      return c.fish ? ["fish"] : [];
    default:
      return [];
  }
}

const MEAT = /chicken|mutton|lamb|beef|pork|pepperoni|keema|kheema|mughlai|non-veg|prawn|crab|meen|fish/;
const VEG_PIECE = /paneer|soya|chaap|dahi|veg|tofu|gobi|mushroom|aloo|kathal|jackfruit|potato|corn|baby ?corn/;
const EGG = /\begg|anda|omelette|benedict/;

type Ctx = {
  diet?: Diet;
  /** Meat may be drawn: a non-veg dish, or diet unknown and the name says meat. */
  meat: (n: string, unknownDefault?: boolean) => boolean;
  /** Egg may be drawn: not veg, and the name (or an egg diet) says egg. */
  egg: (n: string) => boolean;
};

function ctx(diet?: Diet): Ctx {
  return {
    diet,
    meat: (n, unknownDefault) => {
      if (diet === "veg" || diet === "egg") return false;
      if (VEG_PIECE.test(n) && !MEAT.test(n)) return false;
      if (diet === "non_veg") return true;
      return unknownDefault ?? MEAT.test(n);
    },
    egg: (n) => diet !== "veg" && (diet === "egg" || EGG.test(n)),
  };
}

/** A curry's pieces, in the trust order: egg dish -> egg halves, meat only when allowed, else paneer. */
function chunkFor(n: string, c: Ctx, unknownMeat?: boolean): Chunk {
  if (c.diet === "egg" || (c.diet !== "veg" && c.diet !== "non_veg" && EGG.test(n))) return "egg";
  return c.meat(n, unknownMeat) ? "meat" : "paneer";
}

const ORANGE = "#D9622B";
const FISH = /karimeen|bangude|anjal|pomfret|fish|seafood|coastal|mangalorean|ilish|maach|macher|bhetki|surmai|rawas|bangda|masor|\bmeen\b/;
const SEAFOOD = /salmon|tuna|fish|prawn|shrimp|crab|eel|ebi|unagi/;

/** Curry pieces for the world-menu rules: egg, meat only when allowed, paneer only when named, else vegetables. */
function pieces(n: string, c: Ctx): Chunk {
  if (c.diet === "egg" || (c.diet !== "veg" && c.diet !== "non_veg" && EGG.test(n))) return "egg";
  if (c.meat(n)) return "meat";
  return /paneer|tofu|chhena/.test(n) ? "paneer" : "veg";
}
const cur = (gravy: string) => (n: string, c: Ctx): ArtChoice => ({ k: "curry", gravy, chunk: pieces(n, c) });
const dark = (gravy: string) => (n: string, c: Ctx): ArtChoice => {
  const ch = pieces(n, c);
  return { k: "curry", gravy, chunk: ch === "meat" ? "darkMeat" : ch };
};
/** Fritters and dry fries: golden pieces, meat only when the dish may show it. */
const fried = (n: string, c: Ctx): ArtChoice =>
  FISH.test(n) && c.diet !== "veg" && c.diet !== "egg" ? { k: "fish" } : { k: "kebab", meat: c.meat(n), skewers: false };

// Dish words from the wider menu (regional Indian, Asian, Middle Eastern, Mexican, American, bakery).
// Checked before the older rules, so a "paneer burger" is a burger and "Bun Bo Hue" is noodles, not a bun.
const WORLD: Array<[RegExp, (n: string, c: Ctx) => ArtChoice | undefined]> = [
  [/egg (curry|roast|masala)|egg roast/, (n, c) => ({ k: "curry", gravy: "#C8502B", chunk: c.diet === "veg" ? "veg" : "egg" })],
  [/akuri/, (n, c) => ({ k: "breakfast", egg: c.diet !== "veg" })],
  [/ramyeon|maggi|linguine/, () => ({ k: "noodles" })],
  [/egg dosa|open butter masala/, () => ({ k: "dosa" })],
  [/grill platter|mixed grill/, (n, c) => ({ k: "kebab", meat: c.meat(n, true), skewers: true })],
  [/(butter chicken|butter masala|chole|rajma|curry)\b.*bowl/, (n, c) => cur(/chole|rajma/.test(n) ? "#B8742E" : ORANGE)(n, c)],
  [/banh mi|sausage hash/, (n, c) => ({ k: "breakfast", egg: c.egg(n) })],
  [/congress|kadlekai/, () => ({ k: "chaat" })],
  [/smoothie bowl|acai|açaí/, () => ({ k: "sweetBowl", gravy: "#8A3A6A" })],
  [/salad/, (n) => (/fruit/.test(n) ? { k: "fruit" } : { k: "salad" })],
  [/burger|slider/, () => ({ k: "burger" })],
  [/churro/, () => ({ k: "fries", dip: "#5A2E17" })],
  [/\bfries\b|onion rings|wedges|hash brown/, () => ({ k: "fries" })],
  [/momo|gyoza|dumpling|dim sum|mandu|wonton|shumai|siu mai|modak|kozhukatt|kadubu|shapale|sha phaley|\bbao\b/, (n) => ({ k: "dumplings", fried: /fried|kothey|gyoza|mandu|shapale|sha phaley/.test(n) })],
  [/sushi|maki|nigiri|sashimi|kimbap|gimbap|uramaki|(tuna|salmon|tempura|california|cucumber|avocado|crab|cream cheese) roll|roll \(8\)/, (n, c) => ({ k: "sushi", fish: c.diet !== "veg" && c.diet !== "egg" && SEAFOOD.test(n) })],
  [/cinnamon roll|swiss roll|banana (walnut )?bread|tres leches|bebinca|baklava|kunafa|quiche|\btart\b|handvo|mohanthal|ghevar|barfi|burfi|mysore pak|kaju katli/, (n) =>
    /cinnamon|banana|tres leches|baklava|quiche|handvo|ghevar|mysore pak/.test(n)
      ? { k: "cake", top: "#D9A04E", front: "#F0D29A", side: "#E2B878" }
      : /tart/.test(n) ? { k: "cake", top: "#F4D24A", front: "#F2E2C4", side: "#E7D2AE", layer: "#C9944E" }
      : /kunafa/.test(n) ? { k: "cake", top: "#E8862E", front: "#F6E3B4", side: "#E2B266" }
      : { k: "cake", top: "#E9C77E", front: "#F6E6C0", side: "#E8D3A2", layer: "#B5641E" }],
  [/pho\b|bun bo|bun cha|udon|thukpa|thenthuk|gyathuk|japchae|laphing|phing sha|darsaan|fusilli|tagliatelle|ravioli|gnocchi|mac and cheese|tteokbokki/, (n) =>
    /tteokbokki/.test(n) ? { k: "noodles", strand: "#F6EEDC", sauce: "#C8301E" }
      : /mac and cheese/.test(n) ? { k: "noodles", strand: "#F2D58E", sauce: "#F2C14E" }
      : /pesto/.test(n) ? { k: "noodles", strand: "#F2D58E", sauce: "#6E9A3A" }
      : /truffle|tagliatelle/.test(n) ? { k: "noodles", strand: "#F2D58E", sauce: "#EFE2C4" }
      : /fusilli|ravioli|gnocchi/.test(n) ? { k: "noodles", strand: "#F2D58E", sauce: "#C9402B" }
      : { k: "noodles" }],
  [/shawarma|wrap|\bkathi\b|kati roll|frankie|burrito|taco|quesadilla|enchilada|\brolls?\b|corn dog/, (n, c) =>
    /bowl/.test(n) ? { k: "salad" } : /shawarma plate/.test(n) ? fried(n, c) : { k: "wrap" }],
  [/elote|bhutta|corn on the cob/, () => ({ k: "kebab", meat: false, skewers: true })],
  [/shish taouk|pathar ka gosht/, (n, c) => ({ k: "kebab", meat: c.meat(n, true), skewers: true })],
  [/hummus|baba ganoush|muhammara|labneh|guacamole|nachos|salsa|tzatziki|toum|\bdip\b|chutney(\s*\(|$)|pickle|\bachar\b|kimchi|pitika|chokha|bharta|refried|eromba/, (n) => /roti|dosa|idli|litti|khichdi|fafda|rice|sandwich|pancake|jjigae|biryani/.test(n) ? undefined : ({
    k: "dip",
    food: /hummus/.test(n) ? "#E3C48E" : /baba ganoush|bengena|baingan/.test(n) ? "#A88A62" : /muhammara|kimchi|raja mircha|pickle|achar|salsa/.test(n) ? "#C8452A"
      : /labneh|toum|tzatziki/.test(n) ? "#F6F0E2" : /guac/.test(n) ? "#8DB84A" : /nachos/.test(n) ? "#F2C14E" : /refried|soybean|eromba/.test(n) ? "#7A4A30"
      : /mint|coriander|green/.test(n) ? "#5E9A33" : "#E2BE72",
  })],
  // Drinks and sweets the older rules do not name.
  [/falooda/, (n) => ({ k: "drink", liquid: /mango/.test(n) ? "#F4B33C" : "#F2A7B8" })],
  [/rose milk/, () => ({ k: "drink", liquid: "#F4B7C4" })],
  [/banana milk/, () => ({ k: "drink", liquid: "#F6E08A" })],
  [/horchata|ayran|majjig|sambharam/, (n) => (/huli|pulusu/.test(n) ? undefined : { k: "drink", liquid: "#F6F1E4" })],
  [/sarbath|jaljeera|thandai|masala taak|sol ka?dhi/, (n) => ({ k: "drink", liquid: /sol/.test(n) ? "#D58AA8" : /thandai|taak/.test(n) ? "#F3E3C8" : /jaljeera/.test(n) ? "#7A5A2A" : "#C8506A", ice: /jaljeera|sarbath/.test(n), mint: /jaljeera|taak/.test(n) })],
  [/jamaica|shorbot|sharbat|panakam|lemonade|kombucha|detox|\bshot\b|coconut water/, (n) => ({
    k: "drink",
    liquid: /jamaica/.test(n) ? "#8E1F3A" : /detox/.test(n) ? "#8DC04A" : /kombucha|panakam|sattu/.test(n) ? /sattu/.test(n) ? "#D8C3A0" : "#D99A3E" : /coconut/.test(n) ? "#F3F1E4" : /aam/.test(n) ? "#E8C25A" : "#DDEFB5",
    ice: !/shot/.test(n),
    lime: /lemonade|shot/.test(n),
  })],
  [/ragi malt|ragi ambli|\bmalt\b/, () => ({ k: "drink", liquid: "#9C7A62" })],
  [/hot chocolate/, () => ({ k: "cup", surface: "#4A2512", crema: "#6A3A20" })],
  [/kahwa|sulaimani|lebu cha|lal saah/, (n) => ({ k: "cup", surface: /kahwa/.test(n) ? "#D9A84A" : "#9A4A1E", crema: /kahwa/.test(n) ? "#E8C46A" : "#B8622E" })],
  [/flat white|affogato/, () => ({ k: "cup" })],
  [/scoops?\b|sorbet|sundae|banana split|bingsu|party tub/, (n) =>
    /chocolate|fudge|cookies/.test(n) ? { k: "sweet", ball: "#5A2E17", hi: "#7A4A2A", syrup: "#3E1E0E" }
      : /mango|caramel|bingsu/.test(n) ? { k: "sweet", ball: "#F4B33C", hi: "#FBD77A", syrup: "#E89A3A" }
      : /lemon|coconut|vanilla|sitaphal/.test(n) ? { k: "sweet", ball: "#F7F0DC", hi: "#FFFBEE", syrup: "#EFE2BE" }
      : /paan|pista|kesar/.test(n) ? { k: "sweet", ball: "#C9DE9A", hi: "#E4F0C4", syrup: "#F2D28C" }
      : { k: "sweet", ball: "#F5E6C4", hi: "#FFF7E4", syrup: "#F2D28C" }],
  [/paal paniyaram/, () => ({ k: "rasmalai" })],
  [/sevaiyan|payasa|pradhaman|mishti doi|panna cotta|serradura|\brabri\b|shufta|qubani|kavuni|^curd\b/, (n) => /shake/.test(n) ? undefined : ({
    k: "sweetBowl",
    gravy: /qubani|shufta/.test(n) ? "#D9822E" : /kavuni/.test(n) ? "#4A2A3A" : /pradhaman/.test(n) ? "#C98A45" : /mishti doi/.test(n) ? "#E8C79A" : "#F3E3BF",
  })],
  [/unniyappam|date energy|pinni|\bladdu\b|energy balls/, () => ({ k: "sweet", ball: "#7A4A2A", hi: "#9E6A40", syrup: "#EFE2C4" })],
  [/zarda|dresil/, () => ({ k: "rice", style: "yellow" })],
  [/dorayaki|hotteok/, () => ({ k: "pancakes" })],
  [/ragi mudde/, () => ({ k: "sweet", ball: "#5E4436", hi: "#7E6050", syrup: "#C98A3A" })],
  // Breads, buns, bakes and crackers: round golden breads.
  [/croissant|pain au|danish|\bpuff\b|\bbuns?\b|maska|loaf|sourdough|focaccia|pita|manakish|tingmo|tibetan bread|sheermal|girda|luchi|\bpoi\b|bhakri|thepla|khakhra|\bpao\b|litti|biscuit|cookie|macaroon|dilpasand|dilkhush|khapse|thekua|khaja|kodubale|nippattu|thalipeeth|pull-apart|puran poli|obbattu|malpua|til pitha/, () => ({ k: "bread" })],
  [/puttu|sannas|kadambuttu|kuzhi paniyaram|kara kuzhi|khichu/, () => ({ k: "idli" })],
  [/\bdose\b|amboli|ghavan/, () => ({ k: "dosa" })],
  // Fritters and dry fries.
  [/fritter|pakora|pakoda|bajji|bhajji|baje|bonda|punugulu|tempura|karaage|nugget|popcorn|wings|crispy corn|fried cauliflower|maddur vade|kothimbir vadi|patra|pathrode|bhaja\b|pazham pori|pepper fry|\bfry\b|falafel plate|ribs|tabak maaz|shapta|chukka|varuval|mirchi vada|sabudana vada|lollipop|korean fried chicken|tenders|shaking beef|pepper dry|\bchops\b|masala vade|rissóis|croquette|grilled chicken breast|fish cakes/, (n, c) =>
    /stir-fry|stir fry|kadhi/.test(n) ? undefined : fried(n, c)],
  // Rice dishes.
  [/bibimbap|bulgogi rice|\bdon\b|jadoh|bhaat|kolambi|schezwan rice|lemongrass \w+ rice|basil \w+ with rice/, () => ({ k: "rice", style: "fried" })],
  [/lemon rice|galho|pithla/, (n) => (/pithla/.test(n) ? { k: "curry", gravy: "#E8B640", chunk: "veg" } : { k: "rice", style: "yellow" })],
  [/puliyogare|mexican rice|red rice/, (n) => (/kerala|tibetan|^red rice|goan/.test(n) ? { k: "rice", style: "plain" } : { k: "rice", style: "red" })],
  [/matta rice|ghee rice|joha rice|lebanese rice/, () => ({ k: "rice", style: "plain" })],
  [/kuska/, () => ({ k: "biryani", top: "veg" })],
  [/shakshuka/, (n, c) => ({ k: "curry", gravy: "#C8402B", chunk: c.diet === "veg" ? "veg" : "egg" })],
  [/akuri|morning plate|croque|melt\b|panini/, (n, c) => ({ k: "breakfast", egg: c.egg(n) || /akuri/.test(n) && c.diet !== "veg" })],
  // Soups and thin stews: the bowl alone, nothing in it that could mislead.
  [/jjigae|pozole|minestrone|shorba|saaru|bassaru|\bjhol\b|tenga|sweet corn soup/, (n) => /idli|rice|ragi mudde/.test(n) ? undefined : ({ k: "soup", gravy: /sweet corn/.test(n) ? "#F0C24E" : /soppina|soppu/.test(n) ? "#6E9A3A" : /minestrone|jjigae|pozole/.test(n) ? "#C8402B" : "#C9732E" })],
  [/fattoush|tabbouleh|coleslaw|burrata|edamame|morning glory|kachumber|kosambari/, (n) => (/pizza/.test(n) ? undefined : { k: "salad" })],
  // Curries and sabzis from the regional menus, by gravy colour.
  [/yakhni|rezala|pandhra|safed maas|\bolan\b|kurma|datshi|gushtaba|dum ka murgh|caldine|posto|shukto|lau ghonto/, (n, c) =>
    ({ k: "curry", gravy: /caldine/.test(n) ? "#F0C24E" : /ema|kewa|shamdeh/.test(n) ? "#F2E6C2" : "#F1E3C4", chunk: pieces(n, c) })],
  [/nihari|kosha mangsho|laal maas|jungli maas|xacuti|feijoada|thokku|kuzhambu|kozhambu|ennai kathirikai|ennegai|rista|keema|kheema|pork with|smoked pork|kombdi|rassa/, (n, c) =>
    /naan|paratha|samosa|biryani|pulao|dosa|bhaji/.test(n) ? undefined : /laal|jungli|rista/.test(n) ? dark("#9E2A16")(n, c) : dark(/feijoada/.test(n) ? "#4E2A1E" : "#7B3A1A")(n, c)],
  [/huli|kootu|gatte|ghugni|pitla|zunka|batata bhaji|aloo bhujia|kappa|kadle|manoli|usal|misal|khatkhatem|sabzi|sangri|bharli|vangi|baingan|palya|thoran|poriyal|jalfrezi|dum aloo|haak|methi maaz|\bkhar\b|iguru|kodi kura|kadai|mandi|kura\b/, (n, c) =>
    /bath|rice/.test(n) ? undefined : cur(/haak|methi|palya|thoran|poriyal|beans/.test(n) ? "#7DA846" : /misal|usal|dum aloo|jalfrezi|iguru|kura|kadai|mandi|bharli|vangi/.test(n) ? "#C8502B" : /huli|kootu|gatte|ghugni|zunka|bhaji|bhujia|kappa/.test(n) ? "#E8B640" : "#B8742E")(n, c)],
  [/feast|dawat|oota|tiffin for|meal for|family feast|morning plate/, () => ({ k: "thali" })],
  // Second pass over the menu: names that still fell to the generic spread.
  [/marinara|ortolana|funghi|formaggi|diavola|capricciosa|calzone|pollo pesto/, (n, c) => ({ k: "pizza", meat: c.meat(n) })],
  [/bruschetta/, () => ({ k: "breakfast", egg: false })],
  [/crêpe|crepe/, () => ({ k: "pancakes" })],
  [/galette|sali par eedu/, (n, c) => ({ k: "breakfast", egg: c.egg(n) || (c.diet === "egg" || /eedu/.test(n) && c.diet !== "veg") })],
  [/hoppers/, () => ({ k: "dosa" })],
  [/phuchka|jhalmuri|kachori|dahi bhalla|ragda|pattice/, () => ({ k: "chaat" })],
  [/sandesh/, () => ({ k: "sweet", ball: "#F2DDB0", hi: "#FBF0D8", syrup: "#EFE2C4" })],
  [/custard|mousse|watalappan|che ba mau|khubani/, (n) =>
    /che ba mau/.test(n) ? { k: "drink", liquid: "#E9A0B0" } : { k: "sweetBowl", gravy: /mousse/.test(n) ? "#5A2E17" : /watalappan/.test(n) ? "#8A5A3A" : /khubani/.test(n) ? "#D9822E" : "#F0C26A" }],
  [/dodol|shepherd/, (n) => (/dodol/.test(n) ? { k: "cake", top: "#4A2A1E", front: "#6A3A22", side: "#3E1E0E" } : { k: "cake", top: "#D9A04E", front: "#C9732E", side: "#B8622E" })],
  [/doodh|bournvita|\bmilk\b|agua fresca|cooler|lemon ginger/, (n) => ({ k: "drink", liquid: /bournvita/.test(n) ? "#9C7A62" : /agua fresca/.test(n) ? "#F08A8A" : /cooler|lemon/.test(n) ? "#E8E2A0" : "#FBF2DC" })],
  [/oyakodon|katsudon|gyudon|garlic rice|kottu/, () => ({ k: "rice", style: "fried" })],
  [/gobindobhog|vermicelli rice|bagara rice|brown rice|risotto/, () => ({ k: "rice", style: "plain" })],
  [/mujaddara/, () => ({ k: "rice", style: "yellow" })],
  [/kushka/, () => ({ k: "biryani", top: "veg" })],
  [/porotta|pão|rotla|kubbus|nankhatai|lahm bi ajeen|pajeon/, () => ({ k: "bread" })],
  [/chopsuey|tantanmen|pad see ew|mac and/, (n) => (/mac and/.test(n) ? { k: "noodles", strand: "#F2D58E", sauce: "#F2C14E" } : { k: "noodles" })],
  [/larb|asian greens/, () => ({ k: "salad" })],
  [/corn cheese|pol sambol/, (n) => ({ k: "dip", food: /sambol/.test(n) ? "#E8906A" : "#F2C14E" })],
  [/cutlet|chop\b|gota|arancini|dakgangjeong|lukhmi|batata harra|samgyeopsal|al faham/, fried],
  [/sorpotel|boti|salli|clay pot|kosha|sukhem|tonak|tondak/, (n, c) => dark(/tonak|tondak/.test(n) ? "#9E3A1A" : "#6E2E16")(n, c)],
  [/undhiyu|bhendi|bhindi|ghonto|khatkhate|dhansak|parippu|harees/, (n, c) =>
    /harees/.test(n) ? { k: "curry", gravy: "#E8D8B8" } : cur(/undhiyu|bhendi|bhindi/.test(n) ? "#7DA846" : /ghonto/.test(n) ? "#B8742E" : "#E0A630")(n, c)],
  [/tiffin|lamprais/, () => ({ k: "thali" })],
];


// Dish words, first match wins. Tested against the dish (or label) name only; when nothing matches,
// the tile's family picks the art. Order matters: "paneer tikka pizza" is a pizza, "egg biryani" a biryani.
const ART: Array<[RegExp, (n: string, c: Ctx) => ArtChoice | undefined]> = [
  [/pancake|waffle/, () => ({ k: "pancakes" })],
  [/cold brew|iced tea|thai iced/, (n) => ({ k: "drink", liquid: /cold brew/.test(n) ? "#5A3220" : "#E0782F", ice: true })],
  [/\blassi|badam milk/, () => ({ k: "drink", liquid: "#FBF2DC" })],
  [/buttermilk|chaas/, () => ({ k: "drink", liquid: "#F1F2E6", mint: true })],
  [/lime|soda|sherbet|kokum|juice|mojito/, (n) => ({ k: "drink", liquid: /kokum/.test(n) ? "#8E2A5C" : "#DDEFB5", ice: true, lime: true, fizz: true })],
  [/smoothie|shake/, () => ({ k: "drink", liquid: "#E9C58C" })],
  [/\bcola\b/, () => ({ k: "drink", liquid: "#4A2516", ice: true, fizz: true })],
  [/coffee|cappuccino|\blatte\b|espresso|\bcafe\b/, () => ({ k: "cup" })],
  [/chai|\btea\b/, () => ({ k: "cup", surface: "#B98050", crema: "#D9A877" })],
  [/brownie/, () => ({ k: "cake", top: "#5A2E17", front: "#4A2512", side: "#3E1E0E" })],
  [/cheesecake/, () => ({ k: "cake", top: "#F4C24A", front: "#F7E4B5", side: "#EED7A0", layer: "#C9944E" })],
  [/tiramisu|\bcake|pastry/, () => ({ k: "cake", top: "#8A5A3A", front: "#F2E2C4", side: "#E7D2AE", layer: "#7A4A2A" })],
  [/tukda|double ka meetha/, () => ({ k: "cake", top: "#D88A3A", front: "#F0C77E", side: "#E2B266", layer: "#F6E3B4" })],
  [/kesari|halwa/, () => ({ k: "sweetBowl", gravy: "#F0922E" })],
  [/rasmalai|rasgulla|rosogolla/, () => ({ k: "rasmalai" })],
  [/payasam|kheer|phirni|shrikhand|basundi/, () => ({ k: "sweetBowl", gravy: "#F3E3BF" })],
  [/chia|sticky rice|pudding/, () => ({ k: "sweetBowl", gravy: "#F4B33C" })],
  [/oats|yoghurt|yogurt|granola/, () => ({ k: "sweetBowl", gravy: "#F1E8D6" })],
  [/kulfi|ice cream|gelato/, () => ({ k: "sweet", ball: "#F5E6C4", hi: "#FFF7E4", syrup: "#F2D28C" })],
  [/holige|bobbatlu|naan|roti|kulcha|paratha|parotta|phulka|bhature|chapati|garlic bread|rotti/, () => ({ k: "bread" })],
  [/fruit/, () => ({ k: "fruit" })],
  [/gulab|jamun|mysore pak|jalebi|barfi|ladoo|sweet|dessert/, () => ({ k: "sweet" })],
  [/biryani/, (n, c) => ({ k: "biryani", top: c.egg(n) ? "egg" : c.meat(n) ? "leg" : "veg" })],
  [/pizza|margherita|pepperoni/, (n, c) => ({ k: "pizza", meat: c.meat(n) })],
  [/penne|pasta|alfredo|arrabbiata|spaghetti|lasagne/, () => ({ k: "noodles", strand: "#F2D58E", sauce: "#C9402B" })],
  [/noodle|hakka|pad thai|soba|ramen|chow ?mein/, () => ({ k: "noodles" })],
  [/fried rice|pulao/, () => ({ k: "rice", style: "fried" })],
  [/salad|bowl|quinoa|sprout|som tam|avocado|healthy/, () => ({ k: "salad" })],
  [/soup|tom yum|tom kha|rasam|manchow/, (n) => ({ k: "soup", gravy: /tomato/.test(n) ? "#C9402B" : "#E07A3A" })],
  [/omelette|egg|toast|sandwich|benedict|breakfast|bhurji/, (n, c) => ({ k: "breakfast", egg: c.egg(n) })],
  [/kebab|kabab|seekh|tikka|tandoori|satay|chaap|sigri/, (n, c) => ({ k: "kebab", meat: c.meat(n, true), skewers: true })],
  [/\(gravy\)/, (n, c) => ({ k: "curry", gravy: ORANGE, chunk: chunkFor(n, c, true) })],
  [/manchurian|chilli|dragon|65|vepudu|starter/, (n, c) => ({ k: "kebab", meat: c.meat(n, true), skewers: false })],
  // Fish only for a dish that may show fish; otherwise fall through to the next match.
  [FISH, (n, c) => (c.diet === "veg" || c.diet === "egg" ? undefined : { k: "fish" })],
  [/pani ?puri|puri|sev|bhel|chaat|pav bhaji|vada pav|dabeli|samosa|street food/, () => ({ k: "chaat" })],
  [/idli|vada|dhokla|khandvi|idiyappam/, () => ({ k: "idli" })],
  [/dosa|pesarattu|uttapam|appam|chilla|crepe/, () => ({ k: "dosa" })],
  [/curd rice|boiled|jasmine|jeera|steamed rice|^rice/, () => ({ k: "rice", style: "plain" })],
  [/pongal|poha|upma|khichdi/, () => ({ k: "rice", style: "yellow" })],
  [/bisi bele|ulavacharu|tomato rice|bath/, () => ({ k: "rice", style: "red" })],
  [/makhani|rogan|ularthiyathu|roast|sukka|beef|mutton/, (n, c) => ({ k: "curry", gravy: "#7B2E16", chunk: /dal/.test(n) ? undefined : (() => { const ch = chunkFor(n, c, true); return ch === "meat" ? "darkMeat" : ch; })() })],
  [/saag|palak|green curry|gongura/, (n, c) => ({ k: "curry", gravy: "#5E8F2E", chunk: c.meat(n) ? "meat" : "paneer" })],
  [/dal|pappu|kadala|chole|rajma|sambar|tadka/, () => ({ k: "curry", gravy: "#E0A630" })],
  [/stew|korma|avial|malai|raita|kadhi|alfredo/, (n, c) => ({ k: "curry", gravy: "#F1E3C4", chunk: c.meat(n) ? "meat" : c.egg(n) ? "egg" : "veg" })],
  [/paneer|tofu/, () => ({ k: "curry", gravy: ORANGE, chunk: "paneer" })],
  [/curry|masala|butter|chicken|pulusu|salan|vankaya|changezi|gravy|prawn|crab|anda/, (n, c) => ({ k: "curry", gravy: ORANGE, chunk: chunkFor(n, c) })],
  [/thali|meals|sadya|for two|combo|platter|box/, () => ({ k: "thali" })],
];

function familyArt(family: Family, c: Ctx): ArtChoice {
  switch (family) {
    case "biryani":
      return { k: "biryani", top: c.diet === "egg" ? "egg" : c.diet === "non_veg" ? "leg" : "veg" };
    case "south":
      return { k: "dosa" };
    case "tandoor":
      return { k: "curry", gravy: ORANGE, chunk: c.diet === "egg" ? "egg" : c.diet === "non_veg" ? "meat" : "paneer" };
    case "wok":
      return { k: "noodles" };
    case "italian":
      return { k: "pizza", meat: c.diet === "non_veg" };
    case "healthy":
      return { k: "salad" };
    case "thali":
      return { k: "thali" };
    case "chaat":
      return { k: "chaat" };
    case "cafe":
      return { k: "breakfast", egg: c.diet === "egg" };
    case "sweet":
      return { k: "sweet" };
    case "neutral":
      // A generic idea ("Dinner near Koramangala", "A late-night bite"): a spread of small bowls.
      return { k: "spread" };
  }
}

/** The drawing for a dish: its name first, then its family. `diet` unknown = read from the name. */
export function chooseArt(family: Family, name?: string, diet?: Diet): ArtChoice {
  const hay = (name ?? "").toLowerCase();
  const c = ctx(diet);
  if (hay)
    for (const [re, pick] of [...WORLD, ...ART]) {
      if (!re.test(hay)) continue;
      const choice = pick(hay, c);
      if (choice) return choice;
    }
  return familyArt(family, c);
}
